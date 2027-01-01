import { Suspense, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BRAND_NAME } from "./config/brand";
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Check,
  Clapperboard,
  Film,
  Folder,
  FolderKanban,
  Link2,
  Lock,
  Menu,
  Plus,
  Scissors,
  Send,
  SlidersHorizontal,
  User,
  Wand2,
  X,
} from "lucide-react";
import "./analyzer.css";
import "./styles/desktop-liquid.css";
import DesktopRightRail from "./components/analyzer/DesktopRightRail.jsx";
import IdeaForm from "./components/analyzer/IdeaForm.jsx";
import MobilePlatformBranches from "./components/analyzer/MobilePlatformBranches.jsx";
import AnalysisResults from "./components/analyzer/AnalysisResults.jsx";
import PostPilotLogo from "./components/analyzer/PostPilotLogo.jsx";
import InstagramConnectModal from "./components/analyzer/InstagramConnectModal.jsx";
import RecentHistoryBar from "./components/analyzer/RecentHistoryBar.jsx";
import ConnectAccountsView from "./components/analyzer/ConnectAccountsView.jsx";
import ABComparisonResults from "./components/analyzer/ABComparisonResults.jsx";
import AppMenuDrawer from "./components/analyzer/AppMenuDrawer.jsx";
import PopWindowButton from "./components/analyzer/PopWindowButton.jsx";
import AuthModal from "./components/analyzer/AuthModal.jsx";
import AgeConsentModal from "./components/analyzer/AgeConsentModal.jsx";
import DeleteAccountModal from "./components/analyzer/DeleteAccountModal.jsx";
import FeedbackModal from "./components/analyzer/FeedbackModal.jsx";
import { clearEditorDraft } from "./components/analyzer/editorStorage.js";
import LegalFooter from "./components/LegalFooter";
import { clearClientQueryCache } from "./lib/queryCache";
import ProjectsView from "./components/analyzer/ProjectsView.jsx";
import BackgroundWatermark from "./components/analyzer/BackgroundWatermark.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import { readVideoClipMetadata } from "./components/analyzer/videoUtils.js";
import { deleteProjectVideo } from "./components/analyzer/projectVideoStore.js";
import {
  PROJECTS_STORAGE_KEY,
  createProjectRecord,
  deriveProjectTitle,
  serializeClipForProject,
} from "./components/analyzer/projectsStore.js";

import { lazyWithRetry } from "./lib/lazyWithRetry.js";

const PricingModal = lazyWithRetry(() => import("./components/analyzer/PricingModal.jsx"));
const PublishModal = lazyWithRetry(() => import("./components/analyzer/PublishModal.jsx"));
const WorkMiniGamesModal = lazyWithRetry(() => import("./components/analyzer/WorkMiniGamesModal.jsx"));
const ScheduleCalendarView = lazyWithRetry(() => import("./components/analyzer/ScheduleCalendarView.jsx"));
const StudioView = lazyWithRetry(() => import("./components/analyzer/StudioView.jsx"));
const InsightsView = lazyWithRetry(() => import("./components/analyzer/InsightsView.jsx"));
const ClipperView = lazyWithRetry(() => import("./components/analyzer/ClipperView.jsx"));
const VideoEditorView = lazyWithRetry(() => import("./components/analyzer/VideoEditorView.jsx"));

function ViewLoadingFallback() {
  return (
    <div className="pp-skeleton-wrap" aria-label="Loading view">
      <div className="pp-skeleton-card is-tall" />
      <div className="pp-skeleton-card" />
    </div>
  );
}

const IG_STORAGE_KEY = "postpilot_ig_profile_v1";
const HISTORY_STORAGE_KEY = "postpilot_history_v1";
const CONNECTED_PLATFORMS_KEY = "postpilot_connected_platforms_v1";
const SETTINGS_STORAGE_KEY = "postpilot_settings_v1";
const LAST_VIEW_STORAGE_KEY = "postpilot_last_view_v1";
const DEFAULT_SETTINGS = {
  theme: "light",
  themeExplicit: false,
  glassMotion: true,
  defaultNiche: "",
  defaultBand: "",
  autoOpenLab: false,
  selectedPlanId: "free",
};
const FREE_VIEWS = new Set(["analyzer", "projects"]);
const VALID_VIEWS = new Set([
  "analyzer",
  "projects",
  "editor",
  "clipper",
  "studio",
  "planner",
  "insights",
  "connect",
]);
const MAX_HISTORY_ITEMS = 6;

function normalizeTabParam(raw) {
  const clean = String(raw || "").trim().toLowerCase();
  if (clean === "script" || clean === "scripts") return "studio";
  if (clean === "accounts") return "connect";
  if (clean === "calendar") return "planner";
  if (clean === "analytics") return "insights";
  return VALID_VIEWS.has(clean) ? clean : "";
}

function buildStudioUrl(viewId, editorSubView = "ai_edit") {
  const safeTab = VALID_VIEWS.has(viewId) ? viewId : "analyzer";
  if (safeTab === "analyzer") return "/studio";
  const sp = new URLSearchParams();
  sp.set("tab", safeTab);
  if (safeTab === "editor") {
    sp.set("view", editorSubView === "timeline" ? "timeline" : "ai_edit");
  }
  return `/studio?${sp.toString()}`;
}

function saveLastView(viewId, editorSubView) {
  try {
    localStorage.setItem(
      LAST_VIEW_STORAGE_KEY,
      JSON.stringify({
        tab: VALID_VIEWS.has(viewId) ? viewId : "analyzer",
        editorView: editorSubView === "timeline" ? "timeline" : "ai_edit",
      })
    );
  } catch {
    // Ignore storage errors
  }
}

function loadStoredJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed === null || parsed === undefined) return fallback;
    if (Array.isArray(fallback)) {
      return Array.isArray(parsed) ? parsed : fallback;
    }
    if (fallback && typeof fallback === "object") {
      return typeof parsed === "object" && !Array.isArray(parsed) ? parsed : fallback;
    }
    return parsed;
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
  const navigate = useNavigate();
  const [settings, setSettings] = useState(() => {
    const stored = loadStoredJson(SETTINGS_STORAGE_KEY, {});
    return {
      ...DEFAULT_SETTINGS,
      ...stored,
      theme: stored.themeExplicit ? stored.theme : DEFAULT_SETTINGS.theme,
    };
  });
  const [activeView, setActiveView] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const urlTab = normalizeTabParam(params.get("tab"));
    if (urlTab && FREE_VIEWS.has(urlTab)) return urlTab;
    return "analyzer";
  });
  const [editorSubView, setEditorSubView] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("view") === "timeline") return "timeline";
    const stored = loadStoredJson(LAST_VIEW_STORAGE_KEY, null);
    return stored?.editorView === "timeline" ? "timeline" : "ai_edit";
  });
  const [editorDirty, setEditorDirty] = useState(false);
  const [urlResetToken, setUrlResetToken] = useState("");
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
  const [pricingContext, setPricingContext] = useState(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [igProfile, setIgProfile] = useState(() => loadStoredJson(IG_STORAGE_KEY, null));
  const [connectedPlatforms, setConnectedPlatforms] = useState(() =>
    loadStoredJson(CONNECTED_PLATFORMS_KEY, [])
  );
  const [history, setHistory] = useState(() => loadStoredJson(HISTORY_STORAGE_KEY, []));
  const [activeHistoryId, setActiveHistoryId] = useState(null);
  const [projects, setProjects] = useState(() => loadStoredJson(PROJECTS_STORAGE_KEY, []));
  const [activeProjectId, setActiveProjectId] = useState(null);
  const [teleprompterProject] = useState(null);
  const [editorFile, setEditorFile] = useState(null);
  const [publishTarget, setPublishTarget] = useState(null);
  const [videosHubTab, setVideosHubTab] = useState("analytics"); // 'analytics' | 'calendar' | 'projects'
  const [scheduleDraft, setScheduleDraft] = useState(null);
  const [quickAssistantRequest, setQuickAssistantRequest] = useState(null);
  const [toastMsg, setToastMsg] = useState("");
  const [authUser, setAuthUser] = useState(null);
  const [planPolicy, setPlanPolicy] = useState({
    plan: "free",
    maxConnectedPlatforms: 1,
    maxExportResolution: "1080p",
    watermark: false,
  });
  const [authOpen, setAuthOpen] = useState(false);
  const [authReason, setAuthReason] = useState("");
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [pendingView, setPendingView] = useState(null);
  const [miniGamesState, setMiniGamesState] = useState({ open: false, game: "bubbles" });
  const [platformConnections, setPlatformConnections] = useState([]);
  const [cloudReady, setCloudReady] = useState(false);
  const [editorMounted, setEditorMounted] = useState(false);
  const [mobileEditorFullscreen, setMobileEditorFullscreen] = useState(false);
  const [deskDensity, setDeskDensity] = useState("grid"); // 'grid' | 'focus' (desktop >= 1024px)

  const textareaRef = useRef(null);
  const clipUrlRef = useRef(null);
  const toastTimerRef = useRef(null);

  useEffect(() => {
    if (activeView === "editor") {
      setEditorMounted(true);
    }
  }, [activeView]);

  useEffect(() => {
    try {
      localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // Ignore storage quota errors.
    }
  }, [projects]);

  useEffect(() => {
    const onNeedAuth = (e) => {
      const reason = e?.detail?.reason || "Sign in free to continue.";
      setAuthReason(reason);
      setAuthOpen(true);
      showToast(reason);
    };
    const onNeedUpgrade = (e) => {
      const reason = e?.detail?.reason || "Daily free limit reached — view plans.";
      const kind = e?.detail?.kind || "limit_reached";
      setPricingContext({ kind, reason });
      setPricingOpen(true);
      showToast(reason);
    };
    window.addEventListener("pp:open-auth", onNeedAuth);
    window.addEventListener("pp:open-pricing", onNeedUpgrade);
    return () => {
      window.removeEventListener("pp:open-auth", onNeedAuth);
      window.removeEventListener("pp:open-pricing", onNeedUpgrade);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Load Cloudflare D1 session + cloud workspace on mount + sync URL/Back history & OAuth returns
  const hydrateCloudWorkspace = async () => {
    try {
      const res = await fetch("/api/workspace", { credentials: "same-origin" });
      if (!res.ok) return;
      const ws = await res.json();
      if (Array.isArray(ws.projects) && ws.projects.length > 0) setProjects(ws.projects);
      if (Array.isArray(ws.history) && ws.history.length > 0) setHistory(ws.history);
      if (ws.settings && typeof ws.settings === "object" && !Array.isArray(ws.settings) && Object.keys(ws.settings).length > 0) {
        setSettings((prev) => ({ ...prev, ...ws.settings }));
      }
      if (ws.igProfile) setIgProfile(ws.igProfile);
      if (Array.isArray(ws.connectedPlatforms)) setConnectedPlatforms(ws.connectedPlatforms);
      if (Array.isArray(ws.connections)) setPlatformConnections(ws.connections);
      const cr = await fetch("/api/oauth/connections", { credentials: "same-origin" }).catch(() => null);
      if (cr && cr.ok) {
        const cd = await cr.json().catch(() => ({}));
        if (Array.isArray(cd.connections)) setPlatformConnections(cd.connections);
      }
    } catch {
      // Ignore offline errors.
    }
  };

  const syncSessionFromServer = async () => {
    try {
      const res = await fetch("/api/auth", { credentials: "same-origin" });
      const data = await res.json().catch(() => ({}));
      if (data?.planPolicy) {
        setPlanPolicy(data.planPolicy);
      }
      if (data?.authenticated && data?.user) {
        setAuthUser(data.user);
        return data.user;
      }
      setAuthUser(null);
      return null;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const params = new URLSearchParams(window.location.search);
      const oauthOk = params.get("oauth_connected") || params.get("connected");
      const oauthSuccess = params.get("oauth_success");
      const oauthErr = params.get("oauth_error") || params.get("auth_error");
      const resetTok = params.get("reset_token") || "";
      const explicitTab = normalizeTabParam(params.get("tab"));
      const explicitView = params.get("view") === "timeline" ? "timeline" : "ai_edit";
      const storedLast = loadStoredJson(LAST_VIEW_STORAGE_KEY, null);

      if (resetTok) {
        setUrlResetToken(resetTok);
        setAuthOpen(true);
      }

      let intendedTab = explicitTab || normalizeTabParam(storedLast?.tab) || "analyzer";
      let intendedEditorView = explicitTab
        ? explicitView
        : storedLast?.editorView === "timeline"
          ? "timeline"
          : "ai_edit";

      if (oauthOk) {
        intendedTab = "connect";
        showToast(`Connected ${oauthOk} via OAuth`);
      } else if (oauthSuccess) {
        showToast("Signed in with Google");
      } else if (oauthErr) {
        if (params.get("oauth_error")) intendedTab = "connect";
        showToast(oauthErr);
      }

      try {
        const res = await fetch("/api/auth", { credentials: "same-origin" });
        const data = await res.json().catch(() => ({}));
        if (!cancelled && data.planPolicy) {
          setPlanPolicy(data.planPolicy);
          setSettings((prev) => ({
            ...prev,
            selectedPlanId: data.planPolicy.effectivePlan === "pro" ? "pro" : "free",
          }));
        }
        const isAuthed = Boolean(data?.authenticated && data?.user);
        if (!cancelled && isAuthed) {
          setAuthUser(data.user);
          await hydrateCloudWorkspace();
        }
        if (!cancelled) {
          if (!FREE_VIEWS.has(intendedTab) && !isAuthed) {
            if (explicitTab) {
              setPendingView(intendedTab);
              setAuthReason("Sign in to unlock Edit Video, Clip Video, AI tools & Accounts.");
              setAuthOpen(true);
            }
            intendedTab = "analyzer";
          }
          setActiveView(intendedTab);
          setEditorSubView(intendedEditorView);
          saveLastView(intendedTab, intendedEditorView);
          if (!resetTok) {
            window.history.replaceState(
              { tab: intendedTab, editorView: intendedEditorView },
              "",
              buildStudioUrl(intendedTab, intendedEditorView)
            );
          }
        }
      } catch {
        // Offline local mode fallback.
      } finally {
        if (!cancelled) setCloudReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Browser Back / Forward navigation inside /studio (no duplicate entries)
  useEffect(() => {
    const onPopState = () => {
      const path = window.location.pathname;
      if (path !== "/studio" && path !== "/onboarding") return;
      const params = new URLSearchParams(window.location.search);
      const nextTab = normalizeTabParam(params.get("tab")) || "analyzer";
      const nextEditorView = params.get("view") === "timeline" ? "timeline" : "ai_edit";

      if (!FREE_VIEWS.has(nextTab) && !authUser) {
        setPendingView(nextTab);
        setAuthReason("Sign in to open that workspace view.");
        setAuthOpen(true);
        window.history.replaceState(
          { tab: "analyzer", editorView: editorSubView },
          "",
          buildStudioUrl("analyzer", editorSubView)
        );
        setActiveView("analyzer");
        return;
      }

      setActiveView(nextTab);
      setEditorSubView(nextEditorView);
      saveLastView(nextTab, nextEditorView);
    };

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [authUser, editorSubView]);

  // Debounced sync to Cloudflare D1 when signed in
  useEffect(() => {
    if (!authUser || !cloudReady) return undefined;
    const timer = setTimeout(() => {
      fetch("/api/workspace", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings,
          igProfile,
          connectedPlatforms,
          projects,
          history,
          replaceProjects: true,
        }),
      }).catch(() => {});
    }, 800);
    return () => clearTimeout(timer);
  }, [authUser, cloudReady, settings, igProfile, connectedPlatforms, projects, history]);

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
    const viewTitles = {
      analyzer: "Analyse — GritReach Studio",
      projects: "Your Videos — GritReach Studio",
      editor: "Video Editor — GritReach Studio",
      clipper: "MP4 Clipper — GritReach Studio",
      studio: "Script Director — GritReach Studio",
      planner: "Content Calendar — GritReach Studio",
      insights: "Channel Analytics — GritReach Studio",
      connect: "Connect Accounts — GritReach Studio",
    };
    document.title = viewTitles[activeView] || `${BRAND_NAME} Studio`;
  }, [activeView]);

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
    setPlatformConnections((prev) => prev.filter((c) => c.platform !== platformId));
    if (authUser) {
      fetch(`/api/oauth/connections?platform=${encodeURIComponent(platformId)}`, {
        method: "DELETE",
        credentials: "same-origin",
      }).catch(() => {});
    }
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
    if (res.status === 401 || data.code === "auth_required") {
      setAuthReason(data.error || "Sign in free to keep analyzing ideas.");
      setAuthOpen(true);
      throw new Error(data.error || "Sign in free to keep analyzing ideas.");
    }
    if (res.status === 402 || data.code === "upgrade_required") {
      setPricingContext({ kind: "limit_reached", reason: data.error || "Daily free limit reached." });
      setPricingOpen(true);
      showToast(data.error || "Daily free limit reached.");
      throw new Error(data.error || "Daily free limit reached.");
    }
    if (!res.ok) {
      throw new Error(data.error || "Unable to analyze this idea right now.");
    }
    return data;
  }

  async function submit(e) {
    e.preventDefault();
    if (loading) return;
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

  function handleUpdateProject(projOrId, maybePatch) { if (typeof projOrId === "string") { setProjects((prev) => prev.map((p) => (p.id === projOrId ? { ...p, ...maybePatch } : p))); return; } setProjects((prev) => prev.map((p) => (p.id === projOrId.id ? projOrId : p))); }

  function handleDeleteProject(projId) {
    setProjects((prev) => prev.filter((p) => p.id !== projId));
    if (activeProjectId === projId) setActiveProjectId(null);
    deleteProjectVideo(projId);
  }

  function handleOpenProjectInEditor(proj, videoFile) {
    if (videoFile) setEditorFile(videoFile);
    navigateView("editor");
  }

  function handlePublishProject(proj, videoFile) {
    if (!authUser) {
      setAuthReason("Sign in to publish videos to YouTube, Instagram, and Facebook.");
      setAuthOpen(true);
      return;
    }
    setPublishTarget({
      file: videoFile || null,
      title: proj?.title || "",
      caption: proj?.caption || "",
    });
  }

  function handleUseTemplateInAnalyzer(templateText) {
    setActiveProjectId(null);
    setResult(null);
    setAbComparison(null);
    setError("");
    setIdea(templateText);
    commitViewNavigation("analyzer");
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
    commitViewNavigation("analyzer");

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
    a.download = `gritreach-workspace-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Workspace JSON exported");
  }

  function commitViewNavigation(viewId, subViewOverride = null, { replace = false } = {}) {
    const targetTab = VALID_VIEWS.has(viewId) ? viewId : "analyzer";
    const targetSub = subViewOverride || editorSubView;
    const nextUrl = buildStudioUrl(targetTab, targetSub);
    const currentUrl = window.location.pathname + window.location.search;

    setActiveView(targetTab);
    if (subViewOverride) setEditorSubView(targetSub);
    saveLastView(targetTab, targetSub);

    if (currentUrl !== nextUrl) {
      if (replace) {
        window.history.replaceState({ tab: targetTab, editorView: targetSub }, "", nextUrl);
      } else {
        window.history.pushState({ tab: targetTab, editorView: targetSub }, "", nextUrl);
      }
    }
  }

  function navigateView(viewId) {
    if (!FREE_VIEWS.has(viewId) && !authUser) {
      setPendingView(viewId);
      setAuthReason("Sign in to unlock Clip Video, Edit Video, AI tools, Calendar & Publishing.");
      setAuthOpen(true);
      return;
    }
    commitViewNavigation(viewId);
  }

  function handleChangeEditorSubView(nextMode) {
    const safeMode = nextMode === "timeline" ? "timeline" : "ai_edit";
    if (safeMode === editorSubView && activeView === "editor") return;
    commitViewNavigation("editor", safeMode);
  }

  function handleOpenPublishQuickAction() {
    if (!authUser) {
      setAuthReason("Sign in to publish videos to YouTube, Instagram, and Facebook.");
      setAuthOpen(true);
      return;
    }
    setPublishTarget({ file: null, title: activeProject?.title || "", caption: "" });
  }

  const isMobileEditsActive = activeView === "editor" && mobileEditorFullscreen;

  return (
    <div className={`pp-page${isMobileEditsActive ? " is-mobile-edits-fullscreen" : ""}`}>
      {/* Desktop-only (>= 1024px) living drifting dark-grey ambient cloud layers */}
      <div className="gr-desk-ambient-clouds" aria-hidden="true">
        <span className="gr-cloud-orb gr-cloud-1" />
        <span className="gr-cloud-orb gr-cloud-2" />
        <span className="gr-cloud-orb gr-cloud-3" />
        <span className="gr-cloud-orb gr-cloud-4" />
      </div>
      <BackgroundWatermark
        handle={igProfile?.handle}
        niche={niche || settings.defaultNiche}
      />
      <div className={`pp-container${activeView === "editor" ? " is-editor-wide" : ""}`}>
        {!isMobileEditsActive && (
        <header className="pp-header">
          <Link
            to="/"
            className="pp-brand"
            style={{ textDecoration: "none", color: "inherit" }}
            onClick={(e) => {
              if (editorDirty && !window.confirm("Leave the Video Editor? Unexported local clips may need re-linking.")) {
                e.preventDefault();
                return;
              }
              if (authUser) {
                e.preventDefault();
                navigateView("analyzer");
              }
            }}
            aria-label={`Open ${BRAND_NAME} menu or home`}
            title={authUser ? `${BRAND_NAME} Studio Home` : `Back to ${BRAND_NAME} home`}
          >
            <span className="pp-brand-mark" aria-hidden="true">
              <PostPilotLogo size={15} />
            </span>
            <span className="pp-brand-name">{BRAND_NAME}</span>
          </Link>

          {/* Desktop (>= 1024px) Centered Frosted Nav Pill Strip */}
          <nav className="gr-desk-topnav" aria-label="Primary desktop navigation">
            <div className="gr-desk-topnav-track">
              {[
                { id: "analyzer", label: "Analyse" },
                { id: "projects", label: "Videos" },
                { id: "editor", label: "Editor" },
                { id: "clipper", label: "Clipper" },
                { id: "studio", label: "Scripts" },
                { id: "planner", label: "Calendar" },
                { id: "insights", label: "Analytics" },
                { id: "connect", label: "Accounts" },
              ].map((navItem) => {
                const isActive = activeView === navItem.id;
                return (
                  <button
                    key={navItem.id}
                    type="button"
                    className={`gr-desk-topnav-pill${isActive ? " is-active" : ""}`}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => navigateView(navItem.id)}
                  >
                    <span>{navItem.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>

          <div className="pp-header-actions">
            <button
              type="button"
              className={`pp-ig-link-btn pp-header-auth-btn${authUser ? " is-linked" : ""}`}
              onClick={() => {
                if (authUser) {
                  setMenuOpen(true);
                } else {
                  setAuthReason("");
                  setAuthOpen(true);
                }
              }}
              title={
                authUser
                  ? `Signed in as ${authUser.email}`
                  : "Sign in to unlock editing, AI tools, and account backup"
              }
            >
              <User size={13} aria-hidden="true" />
              <span>{authUser ? authUser.name : "Sign In"}</span>
            </button>

            <button
              type="button"
              className={`pp-ig-link-btn pp-header-ig-btn${igProfile?.handle ? " is-linked" : ""}`}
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
        )}

        {!isMobileEditsActive && (
          <div className="gr-mob-subbar" aria-label="Quick support links">
            <button
              type="button"
              className="gr-mob-subbar-btn"
              onClick={() => setMenuOpen(true)}
            >
              Help
            </button>
            <button
              type="button"
              className="gr-mob-subbar-btn"
              onClick={() => setFeedbackOpen(true)}
            >
              Contact Us
            </button>
          </div>
        )}

        <div className={`pp-workspace-shell${activeView === "editor" ? " is-editor-stage" : ""}`}>
          {/* Left Sidebar (Quiet Hairline Rail on >= 1024px) */}
          {!isMobileEditsActive && (
          <aside className="pp-sidebar" aria-label="Workspace navigation">
            {[
              { id: "analyzer", label: "Analyse", sub: "Free test", icon: Wand2, free: true, tip: "Free — analyse your idea before posting" },
              { id: "projects", label: "Your Videos", sub: "YT · IG · FB", icon: Film, free: true, badge: projects.length > 0 ? projects.length : null, tip: "Free — Your YouTube, Instagram & Facebook videos" },
              { id: "editor", label: "Edit Videos", sub: "Cut & SFX", icon: SlidersHorizontal, free: false, tip: "Full timeline video editor & gadgets" },
              { id: "clipper", label: "Clip Videos", sub: "Long → Short", icon: Scissors, free: false, tip: "Cut short clips from long videos" },
              { id: "studio", label: "Scripts", sub: "Hooks & read", icon: Clapperboard, free: false, tip: "Hooks, scripts & teleprompter" },
              { id: "planner", label: "Calendar", sub: "Schedule", icon: Calendar, free: false, tip: "Schedule posting dates" },
              { id: "insights", label: "Analytics", sub: "YT · IG · FB", icon: BarChart3, free: false, tip: "Your YouTube Channel, Instagram & Facebook Profile Analytics" },
              { id: "connect", label: "Accounts", sub: "Link apps", icon: Link2, free: false, badge: connectedPlatforms.length > 0 ? `${connectedPlatforms.length}/3` : null, tip: "Link YouTube, Instagram & Facebook" },
            ].map((item, idx) => {
              const Icon = item.icon;
              const locked = !item.free && !authUser;
              const isActive = activeView === item.id;
              const prefetchEditor =
                item.id === "editor"
                  ? () => {
                      import("./components/analyzer/VideoEditorView.jsx").catch(() => {});
                    }
                  : undefined;
              return (
                <PopWindowButton
                  key={item.id}
                  type="button"
                  style={{ "--side-i": idx }}
                  className={`pp-side-btn${isActive ? " is-active" : ""}${locked ? " is-locked" : ""}`}
                  aria-current={isActive ? "page" : undefined}
                  onMouseEnter={prefetchEditor}
                  onFocus={prefetchEditor}
                  onClick={() => navigateView(item.id)}
                  title={locked ? `${item.tip} (Sign in required)` : item.tip}
                >
                  <span className="pp-side-btn-left">
                    <span className="pp-side-btn-icon" aria-hidden="true">
                      <Icon size={15} />
                    </span>
                    <span className="pp-side-btn-copy">
                      <span>{item.label}</span>
                      <small>{item.sub}</small>
                    </span>
                  </span>
                  {item.badge != null ? (
                    <span className="pp-nav-count">{item.badge}</span>
                  ) : locked ? (
                    <Lock size={11} className="pp-side-lock" aria-hidden="true" />
                  ) : null}
                </PopWindowButton>
              );
            })}

            {/* Desktop (>= 1024px) Quiet Hairline Live Workspace Stats */}
            <div className="gr-desk-left-stats" aria-label="Workspace summary">
              <button
                type="button"
                className="gr-desk-stat-row"
                onClick={() => openPricingModal()}
                style={{
                  width: "100%",
                  border: 0,
                  background: "transparent",
                  padding: "4px 0",
                  cursor: "pointer",
                  fontFamily: "inherit",
                  textAlign: "left",
                }}
                title="View GritReach Plans & Payment Options"
              >
                <span>Plan</span>
                <strong className="gr-desk-tnum" style={{ textDecoration: "underline", textUnderlineOffset: 3 }}>
                  {planPolicy?.effectivePlan === "max"
                    ? "Max · 4K"
                    : planPolicy?.effectivePlan === "pro"
                      ? "Pro · 4K"
                      : "Free · 1080p"}
                </strong>
              </button>
              <div className="gr-desk-stat-row">
                <span>Saved Videos</span>
                <strong className="gr-desk-tnum">{projects.length}</strong>
              </div>
              <div className="gr-desk-stat-row">
                <span>Analyses</span>
                <strong className="gr-desk-tnum">{history.length}</strong>
              </div>
              <div className="gr-desk-stat-row">
                <span>Connected</span>
                <strong
                  className={`gr-desk-tnum${connectedPlatforms.length > 0 ? " gr-desk-stat-emerald" : ""}`}
                >
                  {connectedPlatforms.length}/3
                </strong>
              </div>
            </div>
          </aside>
          )}

          <main className="pp-workspace-main">
            {/* Desktop (>= 1024px) Compact Stage Action Header */}
            {!isMobileEditsActive && activeView !== "editor" && (
              <div className="gr-desk-stage-bar">
                <div className="gr-desk-stage-title-wrap">
                  <h2 className="gr-desk-stage-title">
                    {activeView === "projects"
                      ? "Your Videos"
                      : activeView === "clipper"
                        ? "MP4 Clipper"
                        : activeView === "studio"
                          ? "Script Director"
                          : activeView === "planner"
                            ? "Content Calendar"
                            : activeView === "insights"
                              ? "Channel Analytics"
                              : activeView === "connect"
                                ? "Connected Accounts"
                                : "Analyse"}
                  </h2>
                  <span className="gr-desk-stage-sub gr-desk-tnum">
                    {activeView === "projects"
                      ? `${projects.length} video${projects.length === 1 ? "" : "s"} in workspace`
                      : activeView === "analyzer"
                        ? `${history.length} check${history.length === 1 ? "" : "s"} · ${projects.length} draft${projects.length === 1 ? "" : "s"}`
                        : "Local-first creator studio"}
                  </span>
                </div>

                <div className="gr-desk-stage-controls">
                  {activeView === "analyzer" && (
                    <div className="gr-desk-well gr-desk-seg-pills" role="group" aria-label="Stage layout">
                      <button
                        type="button"
                        className={`gr-desk-seg-btn${deskDensity === "grid" ? " is-active" : ""}`}
                        onClick={() => setDeskDensity("grid")}
                      >
                        Grid
                      </button>
                      <button
                        type="button"
                        className={`gr-desk-seg-btn${deskDensity === "focus" ? " is-active" : ""}`}
                        onClick={() => setDeskDensity("focus")}
                      >
                        Focus
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    className="gr-desk-ghost-cta"
                    onClick={() => navigateView("editor")}
                  >
                    <Plus size={12} strokeWidth={2.2} aria-hidden="true" />
                    <span>New Edit</span>
                  </button>

                  <button
                    type="button"
                    className="gr-desk-primary-cta"
                    onClick={handleOpenPublishQuickAction}
                  >
                    <Plus size={12} strokeWidth={2.2} aria-hidden="true" />
                    <span>Publish Video</span>
                  </button>
                </div>
              </div>
            )}

            {/* Clean, Self-Explanatory Quick Actions Bar */}
            {!isMobileEditsActive && (
            <div className="pp-window-quickbar" role="toolbar" aria-label="Quick workspace actions">
              <PopWindowButton
                type="button"
                className={`pp-quickbar-btn is-publish${publishTarget ? " is-active" : ""}`}
                onClick={handleOpenPublishQuickAction}
              >
                <Send size={13} aria-hidden="true" />
                <span>Publish Video</span>
              </PopWindowButton>
              <PopWindowButton
                type="button"
                className={`pp-quickbar-btn is-mobile-dup${activeView === "editor" ? " is-active" : ""}`}
                aria-pressed={activeView === "editor"}
                onMouseEnter={() => {
                  import("./components/analyzer/VideoEditorView.jsx").catch(() => {});
                }}
                onClick={() => navigateView("editor")}
              >
                <SlidersHorizontal size={13} aria-hidden="true" />
                <span>Edit Video</span>
              </PopWindowButton>
              <PopWindowButton
                type="button"
                className={`pp-quickbar-btn is-mobile-dup${activeView === "projects" ? " is-active" : ""}`}
                aria-pressed={activeView === "projects"}
                onClick={() => navigateView("projects")}
              >
                <FolderKanban size={13} aria-hidden="true" />
                <span>Your Videos</span>
                {projects.length > 0 && <span className="pp-nav-count">{projects.length}</span>}
              </PopWindowButton>
            </div>
            )}

            <div key={activeView} className="pp-view-transition">
          {activeView === "connect" ? (
            <ConnectAccountsView
              connectedIds={connectedPlatforms}
              connections={platformConnections}
              authUser={authUser}
              onSyncAuth={syncSessionFromServer}
              onOpenAuth={(reasonMsg) => {
                setAuthReason(
                  reasonMsg || "Sign in to your GritReach account first to connect your YouTube channel."
                );
                setAuthOpen(true);
              }}
              onSavedConnection={(conn) => {
                if (!conn) return;
                setPlatformConnections((prev) => [
                  ...prev.filter((c) => c.platform !== conn.platform),
                  conn,
                ]);
                showToast(`Saved ${conn.platform} (${conn.handle || "linked"})`);
              }}
              onConnectPlatform={handleConnectPlatform}
              onDisconnectPlatform={handleDisconnectPlatform}
              onBackToAnalyzer={() => navigateView("analyzer")}
            />
          ) : activeView === "clipper" ? (
            <ErrorBoundary label="Clip Videos">
              <Suspense fallback={<ViewLoadingFallback />}>
                <ClipperView
                  defaultNiche={niche || settings.defaultNiche || ""}
                  onSendClipToAnalyzer={handleSendClipToAnalyzer}
                  onSendClipToEditor={(file) => {
                    setEditorFile(file);
                    commitViewNavigation("editor", "timeline");
                  }}
                  onPublishVideo={(payload) => setPublishTarget(payload)}
                  onScheduleVideo={(draft) => {
                    setScheduleDraft(draft);
                    navigateView("planner");
                  }}
                  onSaveProject={handleCreateProject}
                />
              </Suspense>
            </ErrorBoundary>
          ) : activeView === "editor" ? null : activeView === "projects" ? (
            <div className="pp-videos-hub">
              <div className="pp-videos-hub-tabs" role="tablist" aria-label="Your Videos sections">
                {[
                  { id: "analytics", label: "Analytics", icon: BarChart3 },
                  { id: "projects", label: "Projects", icon: FolderKanban, count: projects.length },
                ].map((tab) => {
                  const TabIcon = tab.icon;
                  const active = videosHubTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`pp-videos-hub-tab${active ? " is-active" : ""}`}
                      onClick={() => setVideosHubTab(tab.id)}
                    >
                      <TabIcon size={13} aria-hidden="true" />
                      <span>{tab.label}</span>
                      {tab.count > 0 && <span className="pp-nav-count">{tab.count}</span>}
                    </button>
                  );
                })}
              </div>

              {videosHubTab === "analytics" ? (
                <Suspense fallback={<ViewLoadingFallback />}>
                  <InsightsView
                    compactHeader
                    projects={projects}
                    authUser={authUser}
                    platformConnections={platformConnections}
                    onOpenAnalyzer={() => navigateView("analyzer")}
                    onAskAssistant={(text) => {
                      setQuickAssistantRequest({ text, ts: Date.now() });
                      navigateView("analyzer");
                    }}
                    onUseTopicInIdea={(topic) => handleUseTemplateInAnalyzer(topic)}
                    onOpenProjects={() => setVideosHubTab("projects")}
                    onOpenAccounts={() => navigateView("connect")}
                    onOpenAuth={() => setAuthOpen(true)}
                  />
                </Suspense>
              ) : (
                <ProjectsView
                  projects={projects}
                  onCreateProject={handleCreateProject}
                  onUpdateProject={handleUpdateProject}
                  onDeleteProject={handleDeleteProject}
                  onOpenInEditor={handleOpenProjectInEditor}
                  onPublishProject={handlePublishProject}
                  onScheduleProject={(draft) => {
                    setScheduleDraft(draft);
                    setVideosHubTab("calendar");
                  }}
                />
              )}
            </div>
          ) : activeView === "planner" ? (
            <Suspense fallback={<ViewLoadingFallback />}>
              <ScheduleCalendarView
                projects={projects}
                authUser={authUser}
                platformConnections={platformConnections}
                initialScheduleDraft={scheduleDraft}
                onClearInitialDraft={() => setScheduleDraft(null)}
                onOpenAccounts={() => navigateView("connect")}
                onOpenAuth={(reason) => {
                  if (reason) setAuthReason(reason);
                  setAuthOpen(true);
                }}
                onToast={showToast}
              />
            </Suspense>
          ) : activeView === "studio" ? (
            <Suspense fallback={<ViewLoadingFallback />}>
              <StudioView
                projects={projects}
                defaultNiche={niche || settings.defaultNiche || ""}
                initialScriptProject={teleprompterProject}
                onUseTemplateInAnalyzer={handleUseTemplateInAnalyzer}
                onCreateProject={handleCreateProject}
                onUpdateProject={handleUpdateProject}
              />
            </Suspense>
          ) : activeView === "insights" ? (
            <Suspense fallback={<ViewLoadingFallback />}>
              <InsightsView
                projects={projects}
                authUser={authUser}
                platformConnections={platformConnections}
                onOpenAnalyzer={() => navigateView("analyzer")}
                onAskAssistant={(text) => {
                  setQuickAssistantRequest({ text, ts: Date.now() });
                  navigateView("analyzer");
                }}
                onUseTopicInIdea={(topic) => handleUseTemplateInAnalyzer(topic)}
                onOpenProjects={() => {
                  setVideosHubTab("projects");
                  navigateView("projects");
                }}
                onOpenAccounts={() => navigateView("connect")}
                onOpenAuth={() => setAuthOpen(true)}
              />
            </Suspense>
          ) : (
            <div className={`gr-analyse-canvas${!loading && !result && !abComparison && !error ? " is-idle" : ""}`}>
              {!loading && !result && !abComparison && !error && (
                <MobilePlatformBranches
                  connectedPlatforms={connectedPlatforms}
                  onOpenConnect={() => navigateView("connect")}
                />
              )}
              <div className="gr-analyse-dock">
                <div className="gr-analyse-heading-row">
                  <h1 className="gr-analyse-title">Analyse</h1>
                  <span className="gr-analyse-context">(before you publish)</span>
                </div>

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
                authUser={authUser}
                connectedPlatforms={connectedPlatforms}
                quickAssistantRequest={quickAssistantRequest}
                onClearQuickAssistant={() => setQuickAssistantRequest(null)}
                onOpenAccounts={() => navigateView("connect")}
                activeProject={activeProject}
                onSaveDraft={handleSaveCurrentToProjects}
                loading={loading}
                textareaRef={textareaRef}
                onOpenHookGame={() => setMiniGamesState({ open: true, game: "bubbles" })}
                onSubmit={submit}
              />
              </div>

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

              {/* Desktop (>= 1024px) Spacious 2-Column .glass-panel Journal Grid */}
              {deskDensity === "grid" && (
                <div className="gr-desk-journal-grid" aria-label="Studio workspace cards">
                  {/* Card 1: Latest Idea Check or Outlier Readiness */}
                  {history[0] ? (
                    <article className="glass-panel gr-desk-journal-card">
                      <div className="gr-desk-jcard-head">
                        <div className="gr-desk-jcard-tags">
                          <span className="gr-desk-muted-chip">
                            {history[0].niche || history[0].result?.niche || "Idea Signal"}
                          </span>
                          <span className="gr-desk-muted-chip">
                            {history[0].result?.tone || "Short-form"}
                          </span>
                        </div>
                        <span
                          className={`gr-desk-jcard-metric gr-desk-tnum${
                            (history[0].result?.verdict_action || "").toLowerCase() === "post"
                              ? " is-emerald"
                              : ""
                          }`}
                        >
                          {history[0].result?.market_signal?.outliers?.[0]?.outlierMultiplier
                            ? `${history[0].result.market_signal.outliers[0].outlierMultiplier}x outlier`
                            : history[0].result?.verdict_action || "Reviewed"}
                        </span>
                      </div>

                      <div className="gr-desk-jcard-well">
                        <div className="gr-desk-jcard-spark">
                          <span className="gr-desk-micro-label">RETENTION &amp; HOOK SIGNAL</span>
                          <svg
                            viewBox="0 0 240 52"
                            fill="none"
                            style={{ width: "100%", height: "54px" }}
                            aria-hidden="true"
                          >
                            <path
                              d="M4 38 L38 22 L72 28 L108 12 L146 19 L184 9 L236 15"
                              stroke="#171717"
                              strokeWidth="1.6"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M4 38 L38 22 L72 28 L108 12 L146 19 L184 9 L236 15 L236 50 L4 50 Z"
                              fill="rgba(23,23,23,0.05)"
                            />
                          </svg>
                          <span className="gr-desk-stage-sub gr-desk-tnum">
                            {history[0].result?.market_signal?.medianViews
                              ? `Median ${Number(history[0].result.market_signal.medianViews).toLocaleString()} views`
                              : "Ready to open full diagnosis"}
                          </span>
                        </div>
                      </div>

                      <div>
                        <h3 className="gr-desk-jcard-title">
                          {history[0].ideaText || "Latest Idea Check"}
                        </h3>
                        <p className="gr-desk-jcard-body">
                          {history[0].result?.verdict ||
                            "Click below to reload this idea check and title pivots."}
                        </p>
                      </div>

                      <div className="gr-desk-jcard-foot">
                        <button
                          type="button"
                          className="gr-desk-jcard-link"
                          onClick={() => handleSelectHistory(history[0])}
                        >
                          Load analysis →
                        </button>
                        <button
                          type="button"
                          className="gr-desk-jcard-link"
                          onClick={() => navigateView("studio")}
                        >
                          Open Script Director
                        </button>
                      </div>
                    </article>
                  ) : (
                    <article className="glass-panel gr-desk-journal-card">
                      <div className="gr-desk-jcard-head">
                        <div className="gr-desk-jcard-tags">
                          <span className="gr-desk-muted-chip">Outlier Check</span>
                          <span className="gr-desk-muted-chip">YouTube · Reels</span>
                        </div>
                        <span className="gr-desk-jcard-metric gr-desk-tnum">0 checks</span>
                      </div>

                      <div className="gr-desk-jcard-well">
                        <div className="gr-desk-jcard-spark">
                          <span className="gr-desk-micro-label">MARKET BASELINE CURVE</span>
                          <svg
                            viewBox="0 0 240 52"
                            fill="none"
                            style={{ width: "100%", height: "54px" }}
                            aria-hidden="true"
                          >
                            <path
                              d="M4 40 C44 36, 68 18, 112 22 C154 26, 186 10, 236 12"
                              stroke="#525252"
                              strokeWidth="1.5"
                              strokeDasharray="3 3"
                            />
                          </svg>
                          <span className="gr-desk-stage-sub">
                            Enter a topic above to pull live outlier multipliers
                          </span>
                        </div>
                      </div>

                      <div>
                        <h3 className="gr-desk-jcard-title">Live Market Outlier Signal</h3>
                        <p className="gr-desk-jcard-body">
                          Compares your next hook against recent 2x+ competing uploads and channel baseline.
                        </p>
                      </div>

                      <div className="gr-desk-jcard-foot">
                        <button
                          type="button"
                          className="gr-desk-jcard-link"
                          onClick={() => textareaRef.current?.focus()}
                        >
                          Focus idea input →
                        </button>
                        <button
                          type="button"
                          className="gr-desk-jcard-link"
                          onClick={() => navigateView("insights")}
                        >
                          Channel Analytics
                        </button>
                      </div>
                    </article>
                  )}

                  {/* Card 2: Latest Saved Video Project or Local Cut Studio */}
                  {projects[0] ? (
                    <article className="glass-panel gr-desk-journal-card">
                      <div className="gr-desk-jcard-head">
                        <div className="gr-desk-jcard-tags">
                          {(projects[0].platforms || ["youtube"]).slice(0, 2).map((pid) => (
                            <span key={pid} className="gr-desk-muted-chip">
                              {pid === "youtube" ? "YouTube" : pid === "instagram" ? "Instagram" : "Facebook"}
                            </span>
                          ))}
                        </div>
                        <span className="gr-desk-jcard-metric gr-desk-tnum">
                          {projects[0].clipMeta?.durationFormatted || "Draft"}
                        </span>
                      </div>

                      <div className="gr-desk-jcard-well">
                        {projects[0].clipMeta?.thumbnailUrl ? (
                          <img
                            src={projects[0].clipMeta.thumbnailUrl}
                            alt={projects[0].title || "Project preview"}
                            loading="lazy"
                          />
                        ) : (
                          <div className="gr-desk-jcard-spark">
                            <span className="gr-desk-micro-label">VIDEO DRAFT</span>
                            <span className="gr-desk-stage-sub gr-desk-tnum">
                              {projects[0].clipMeta?.aspectLabel || "1080p · Zero watermark"}
                            </span>
                          </div>
                        )}
                      </div>

                      <div>
                        <h3 className="gr-desk-jcard-title">
                          {projects[0].title || "Untitled Video"}
                        </h3>
                        <p className="gr-desk-jcard-body">
                          {projects[0].result?.verdict ||
                            projects[0].caption ||
                            projects[0].ideaText ||
                            "Saved in Your Videos — open to review, cut, or schedule."}
                        </p>
                      </div>

                      <div className="gr-desk-jcard-foot">
                        <button
                          type="button"
                          className="gr-desk-jcard-link"
                          onClick={() => {
                            setVideosHubTab("projects");
                            navigateView("projects");
                          }}
                        >
                          Open in Videos →
                        </button>
                        <button
                          type="button"
                          className="gr-desk-jcard-link"
                          onClick={() => navigateView("editor")}
                        >
                          Open Timeline
                        </button>
                      </div>
                    </article>
                  ) : (
                    <article className="glass-panel gr-desk-journal-card">
                      <div className="gr-desk-jcard-head">
                        <div className="gr-desk-jcard-tags">
                          <span className="gr-desk-muted-chip">Timeline &amp; Captions</span>
                          <span className="gr-desk-muted-chip">1080p Free</span>
                        </div>
                        <span className="gr-desk-jcard-metric gr-desk-tnum is-emerald">Ready</span>
                      </div>

                      <div className="gr-desk-jcard-well">
                        <div className="gr-desk-jcard-spark">
                          <span className="gr-desk-micro-label">LOCAL RENDER PIPELINE</span>
                          <svg
                            viewBox="0 0 240 52"
                            fill="none"
                            style={{ width: "100%", height: "54px" }}
                            aria-hidden="true"
                          >
                            <rect x="6" y="12" width="84" height="12" rx="4" fill="rgba(23,23,23,0.14)" />
                            <rect x="96" y="12" width="64" height="12" rx="4" fill="rgba(23,23,23,0.22)" />
                            <rect x="166" y="12" width="68" height="12" rx="4" fill="rgba(23,23,23,0.14)" />
                            <rect x="24" y="30" width="142" height="10" rx="3" fill="rgba(23,23,23,0.08)" />
                          </svg>
                          <span className="gr-desk-stage-sub gr-desk-tnum">
                            0 watermarks · Browser-native MP4
                          </span>
                        </div>
                      </div>

                      <div>
                        <h3 className="gr-desk-jcard-title">Cut, Caption &amp; Flip-Publish</h3>
                        <p className="gr-desk-jcard-body">
                          Trim quiet pauses, sync word-level captions, and schedule across YouTube, IG &amp; FB.
                        </p>
                      </div>

                      <div className="gr-desk-jcard-foot">
                        <button
                          type="button"
                          className="gr-desk-jcard-link"
                          onClick={() => navigateView("editor")}
                        >
                          Open Video Editor →
                        </button>
                        <button
                          type="button"
                          className="gr-desk-jcard-link"
                          onClick={() => navigateView("planner")}
                        >
                          30-Day Calendar
                        </button>
                      </div>
                    </article>
                  )}
                </div>
              )}
            </div>
          )}

            </div>

            {/* Lazy-mount VideoEditorView on first visit, then keep mounted across tab switches */}
            {editorMounted && (
              <div style={{ display: activeView === "editor" ? undefined : "none" }}>
                <ErrorBoundary label="Video Editor">
                  <Suspense fallback={<ViewLoadingFallback />}>
                    <VideoEditorView
                      isVisible={activeView === "editor"}
                      initialFile={editorFile}
                      externalEditorMode={editorSubView}
                      onChangeEditorMode={handleChangeEditorSubView}
                      onMobileFullscreenChange={setMobileEditorFullscreen}
                      onUnsavedChange={setEditorDirty}
                      maxExportResolution={planPolicy?.maxExportResolution || "1080p"}
                      onClearInitialFile={() => setEditorFile(null)}
                      onSendToAnalyzer={handleSendClipToAnalyzer}
                      onPublishVideo={(payload) => setPublishTarget(payload)}
                      onScheduleVideo={(draft) => {
                        setScheduleDraft(draft);
                        navigateView("planner");
                      }}
                      onSaveProject={handleCreateProject}
                    />
                  </Suspense>
                </ErrorBoundary>
              </div>
            )}
          </main>

          {/* Desktop (>= 1024px) Cohesive Right Sidebar (.glass-panel) */}
          {!isMobileEditsActive && activeView !== "editor" && (
            <DesktopRightRail
              projects={projects}
              history={history}
              connectedCount={connectedPlatforms.length}
              planLabel={planPolicy?.effectivePlan === "pro" ? "Pro" : "Free"}
              activeHistoryId={activeHistoryId}
              onSelectHistory={(item) => {
                handleSelectHistory(item);
                if (activeView !== "analyzer") navigateView("analyzer");
              }}
              onOpenProject={(proj) => {
                setActiveProjectId(proj?.id || null);
                setVideosHubTab("projects");
                navigateView("projects");
              }}
            />
          )}
        </div>
        {activeView !== "editor" && <LegalFooter variant="app" />}
      </div>

      {!isMobileEditsActive && (
        <nav className="gr-mob-bottom-nav" aria-label="Mobile workspace navigation">
          <button
            type="button"
            className={`gr-mob-nav-tab${activeView === "analyzer" ? " is-active" : ""}`}
            aria-current={activeView === "analyzer" ? "page" : undefined}
            onClick={() => navigateView("analyzer")}
          >
            <Wand2 size={18} strokeWidth={1.7} aria-hidden="true" />
            <span>Studio</span>
          </button>
          <button
            type="button"
            className={`gr-mob-nav-tab${activeView === "projects" ? " is-active" : ""}`}
            aria-current={activeView === "projects" ? "page" : undefined}
            onClick={() => navigateView("projects")}
          >
            <Film size={18} strokeWidth={1.7} aria-hidden="true" />
            <span>Videos</span>
          </button>
          <button
            type="button"
            className={`gr-mob-nav-tab${activeView === "editor" ? " is-active" : ""}`}
            aria-current={activeView === "editor" ? "page" : undefined}
            onClick={() => navigateView("editor")}
          >
            {!authUser && <Lock size={10} className="gr-mob-nav-lock" aria-hidden="true" />}
            <SlidersHorizontal size={18} strokeWidth={1.7} aria-hidden="true" />
            <span>Editor</span>
          </button>
          <button
            type="button"
            className={`gr-mob-nav-tab${activeView === "planner" ? " is-active" : ""}`}
            aria-current={activeView === "planner" ? "page" : undefined}
            onClick={() => navigateView("planner")}
          >
            {!authUser && <Lock size={10} className="gr-mob-nav-lock" aria-hidden="true" />}
            <Calendar size={18} strokeWidth={1.7} aria-hidden="true" />
            <span>Calendar</span>
          </button>
          <button
            type="button"
            className={`gr-mob-nav-tab${menuOpen ? " is-active" : ""}`}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <Menu size={18} strokeWidth={1.7} aria-hidden="true" />
            <span>More</span>
          </button>
        </nav>
      )}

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
        authUser={authUser}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={async () => {
          if (editorDirty && !window.confirm("Sign out? Unexported local clips in the Video Editor will be cleared.")) {
            return;
          }
          await fetch("/api/auth", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "logout" }),
          }).catch(() => {});
          setAuthUser(null);
          setPlatformConnections([]);
          setMenuOpen(false);
          setAuthOpen(false);
          setIgModalOpen(false);
          setPricingOpen(false);
          setDeleteAccountOpen(false);
          setPublishTarget(null);
          setPendingView(null);
          setAuthReason("");
          setMiniGamesState({ open: false, game: "bubbles" });
          setEditorMounted(false);
          clearClientQueryCache();
          navigate("/get-started", { replace: true });
        }}
        igProfile={igProfile}
        connectedCount={connectedPlatforms.length}
        historyCount={history.length}
        projectsCount={projects.length}
        activeView={activeView}
        selectedPlanId={planPolicy?.effectivePlan === "pro" ? "pro" : "free"}
        onNavigateView={(viewId) => navigateView(viewId)}
        onOpenConnectView={() => navigateView("connect")}
        onOpenIgModal={() => setIgModalOpen(true)}
        onOpenPricing={() => {
          setPricingContext(null);
          setPricingOpen(true);
        }}
        onExportWorkspace={handleExportWorkspace}
        onClearHistory={clearHistory}
        onOpenDeleteAccount={() => setDeleteAccountOpen(true)}
        onOpenFeedback={() => setFeedbackOpen(true)}
        onClose={() => setMenuOpen(false)}
      />

      <AgeConsentModal
        isOpen={Boolean(authUser && !authUser.ageConfirmed18Plus)}
        authUser={authUser}
        onConfirmed={(updatedUser) => {
          if (updatedUser) setAuthUser(updatedUser);
          showToast("Age & privacy confirmation saved");
        }}
        onUnder18Blocked={async () => {
          await fetch("/api/auth", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "logout" }),
          }).catch(() => {});
          setAuthUser(null);
          setPlatformConnections([]);
          setMenuOpen(false);
          setAuthOpen(false);
          setIgModalOpen(false);
          setPricingOpen(false);
          setDeleteAccountOpen(false);
          setPublishTarget(null);
          setPendingView(null);
          setAuthReason("");
          setMiniGamesState({ open: false, game: "bubbles" });
          setEditorMounted(false);
          clearClientQueryCache();
          navigate("/get-started", {
            replace: true,
            state: { authNotice: "Signed out — parental consent required under 18." },
          });
        }}
      />

      <DeleteAccountModal
        isOpen={deleteAccountOpen}
        authUser={authUser}
        onDeleted={async () => {
          setDeleteAccountOpen(false);
          setAuthUser(null);
          setPlatformConnections([]);
          setConnectedPlatforms([]);
          setProjects([]);
          setHistory([]);
          setIgProfile(null);
          setMenuOpen(false);
          setAuthOpen(false);
          setIgModalOpen(false);
          setPricingOpen(false);
          setPublishTarget(null);
          setPendingView(null);
          setAuthReason("");
          setMiniGamesState({ open: false, game: "bubbles" });
          setEditorMounted(false);
          clearClientQueryCache();
          await clearEditorDraft();
          try {
            localStorage.removeItem(PROJECTS_STORAGE_KEY);
            localStorage.removeItem(HISTORY_STORAGE_KEY);
            localStorage.removeItem(CONNECTED_PLATFORMS_KEY);
            localStorage.removeItem(IG_STORAGE_KEY);
          } catch {
            // Ignore local storage errors
          }
          navigate("/get-started", {
            replace: true,
            state: { authNotice: "Account and cloud data erased." },
          });
        }}
        onClose={() => setDeleteAccountOpen(false)}
      />

      <AuthModal
        isOpen={authOpen}
        reason={authReason}
        initialResetToken={urlResetToken}
        seedWorkspace={{
          settings,
          igProfile,
          connectedPlatforms,
          projects,
          history,
        }}
        onAuthSuccess={async (user, isNew) => {
          setAuthUser(user);
          if (!isNew) {
            await hydrateCloudWorkspace();
          }
          const dest = pendingView || activeView;
          commitViewNavigation(dest, null, { replace: true });
          setPendingView(null);
          setAuthReason("");
          setUrlResetToken("");
          showToast(`Signed in as ${user.name}`);
        }}
        onClose={() => {
          setAuthOpen(false);
          setPendingView(null);
          setAuthReason("");
          setUrlResetToken("");
        }}
      />

      <FeedbackModal
        isOpen={feedbackOpen}
        onSubmitted={(type) =>
          showToast(type === "bug_report" ? "Bug report sent — thank you!" : "Feature request sent — thank you!")
        }
        onClose={() => setFeedbackOpen(false)}
      />

      {pricingOpen && (
        <Suspense fallback={null}>
          <PricingModal
            isOpen={pricingOpen}
            selectedPlanId={planPolicy?.effectivePlan === "pro" ? "pro" : "free"}
            authUser={authUser}
            pricingContext={pricingContext}
            onPlanUpdated={(data) => {
              if (data?.cancelAtPeriodEnd) {
                setAuthUser((prev) =>
                  prev
                    ? { ...prev, cancelAtPeriodEnd: true, canceledAt: data.canceledAt || prev.canceledAt }
                    : prev
                );
                showToast("Subscription renewal canceled");
              }
            }}
            onClose={() => {
              setPricingOpen(false);
              setPricingContext(null);
            }}
          />
        </Suspense>
      )}

      {Boolean(publishTarget) && (
        <Suspense fallback={null}>
          <PublishModal
            isOpen={Boolean(publishTarget)}
            file={publishTarget?.file || null}
            defaultTitle={publishTarget?.title || ""}
            defaultCaption={publishTarget?.caption || ""}
            authUser={authUser}
            platformConnections={platformConnections}
            onOpenAuth={() => setAuthOpen(true)}
            onGoToAccounts={() => navigateView("connect")}
            onClose={() => setPublishTarget(null)}
          />
        </Suspense>
      )}

      {miniGamesState.open && (
        <Suspense fallback={null}>
          <WorkMiniGamesModal
            isOpen={miniGamesState.open}
            initialGame={miniGamesState.game}
            ideaText={idea}
            onApplyCleanedIdea={(cleaned) => {
              setIdea(cleaned);
              navigateView("analyzer");
              showToast("Applied fluff-free hook!");
            }}
            onOpenEditor={() => navigateView("editor")}
            onClose={() => setMiniGamesState((prev) => ({ ...prev, open: false }))}
          />
        </Suspense>
      )}

      {toastMsg && (
        <div className="pp-toast pp-glass" role="status" aria-live="polite">
          <Check size={13} aria-hidden="true" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
