import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  Film,
  Heart,
  Link2,
  Loader2,
  MessageSquare,
  NotebookPen,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
  Wand2,
  X,
} from "lucide-react";
import CountUpNumber from "../ui/CountUpNumber.jsx";
import { cachedFetchJson, invalidateQueryCache } from "../../lib/queryCache";

const CHANNELS = [
  { id: "youtube", label: "YouTube Channel", short: "YT", accent: "#ef4444" },
  { id: "instagram", label: "Instagram Profile", short: "IG", accent: "#e1306c" },
  { id: "facebook", label: "Facebook Page", short: "FB", accent: "#1877f2" },
];

const EMPTY_PLATFORM = {
  connected: false,
  live: false,
  recentVideos: [],
};

function fmtNum(n) {
  const v = Number(n) || 0;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return String(v);
}

function fmtRelativeTime(iso) {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "just now";
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

/**
 * Your Channel & Profile Analytics:
 * Live YouTube, Instagram, and Facebook stats paired with D1-cached Channel Notes
 * and interactive Click-Any-Video AI Reviews.
 */
export default function InsightsView({
  projects = [],
  authUser = null,
  platformConnections = [],
  compactHeader = false,
  onOpenAnalyzer,
  onAskAssistant,
  onUseTopicInIdea,
  onOpenProjects,
  onOpenAccounts,
  onOpenAuth,
}) {
  const [activePlatform, setActivePlatform] = useState("youtube");
  const [loading, setLoading] = useState(false);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [fetchErr, setFetchErr] = useState("");
  const abortRef = useRef(null);

  // Channel-level "What's Missing & How to Improve" AI coaching (D1-cached)
  const [coachingByPlatform, setCoachingByPlatform] = useState({});
  const [coachingLoading, setCoachingLoading] = useState(false);
  const [coachingErr, setCoachingErr] = useState("");
  const autoCoachedRef = useRef(new Set());

  // Channel Notes state (collapsed by default so top KPI + coaching stay above the fold)
  const [notesOpen, setNotesOpen] = useState(false);
  const [notesByPlatform, setNotesByPlatform] = useState({});
  const [noteStatus, setNoteStatus] = useState(""); // "" | "saving" | "saved" | "error"
  const noteSaveTimerRef = useRef(0);

  // Click-Any-Video AI Review drawer/sheet state
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewErr, setReviewErr] = useState("");
  const [reviewData, setReviewData] = useState(null);
  const [reviewedMap, setReviewedMap] = useState({ youtube: [], instagram: [], facebook: [] });

  const loadAnalytics = useCallback(async (force = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setFetchErr("");
    try {
      const data = await cachedFetchJson(
        "channel_analytics",
        async () => {
          const res = await fetch("/api/channel-analytics", {
            signal: controller.signal,
            credentials: "same-origin",
          });
          const json = await res.json().catch(() => ({}));
          if (res.status === 401) {
            onOpenAuth?.();
            return null;
          }
          if (!res.ok) throw new Error(json.error || "Could not load channel analytics.");
          return json;
        },
        { ttlMs: 60_000, force }
      );
      if (!data) return;
      setAnalyticsData(data);
      if (data.reviewedVideoIds) {
        setReviewedMap(data.reviewedVideoIds);
      }
      if (data.coachingByPlatform) {
        setCoachingByPlatform(data.coachingByPlatform);
      }
      if (data.notes) {
        const nextNotes = {};
        for (const [k, v] of Object.entries(data.notes)) {
          nextNotes[k] = v?.noteText || "";
        }
        setNotesByPlatform(nextNotes);
      }
      // Auto-select the first live connected platform if YouTube isn't connected yet
      const pMap = data.platforms || {};
      setActivePlatform((prev) => {
        if (pMap[prev]?.live || pMap[prev]?.connected) return prev;
        if (pMap.youtube?.live || pMap.youtube?.connected) return "youtube";
        if (pMap.instagram?.live || pMap.instagram?.connected) return "instagram";
        if (pMap.facebook?.live || pMap.facebook?.connected) return "facebook";
        return prev;
      });
    } catch (err) {
      if (err?.name === "AbortError") return;
      setFetchErr(err.message || "Could not load channel analytics.");
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [onOpenAuth]);

  const loadChannelCoaching = useCallback(
    async (platId, forceRefresh = false) => {
      if (!authUser) return;
      setCoachingLoading(true);
      setCoachingErr("");
      try {
        const res = await fetch("/api/channel-analytics?action=channel_coaching", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ platform: platId, forceRefresh }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 402 || data.code === "upgrade_required") {
          window.dispatchEvent(
            new CustomEvent("pp:open-pricing", {
              detail: { reason: data.error || "Daily AI coaching limit reached." },
            })
          );
        }
        if (!res.ok) {
          throw new Error(data.error || "Could not generate channel diagnosis right now.");
        }
        if (data.coaching) {
          setCoachingByPlatform((prev) => ({
            ...prev,
            [platId]: {
              coaching: data.coaching,
              model: data.model || "",
              updatedAt: data.updatedAt || new Date().toISOString(),
            },
          }));
          invalidateQueryCache("channel_analytics");
        }
      } catch (err) {
        setCoachingErr(err?.message || "Could not analyze channel right now.");
      } finally {
        setCoachingLoading(false);
      }
    },
    [authUser]
  );

  useEffect(() => {
    loadAnalytics();
    return () => {
      abortRef.current?.abort();
      clearTimeout(noteSaveTimerRef.current);
    };
  }, [loadAnalytics, authUser, platformConnections]);

  const currentChannelMeta = CHANNELS.find((c) => c.id === activePlatform) || CHANNELS[0];
  const livePlatform = analyticsData?.platforms?.[activePlatform] || EMPTY_PLATFORM;

  const reviewedSet = useMemo(
    () => new Set(reviewedMap[activePlatform] || []),
    [reviewedMap, activePlatform]
  );

  const currentNote = notesByPlatform[activePlatform] || "";
  const activeCoachingEntry = coachingByPlatform[activePlatform] || null;
  const activeCoaching = activeCoachingEntry?.coaching || null;

  // Deterministic client-side fallback health stats in case cached payload predates health field
  const channelHealth = useMemo(() => {
    if (livePlatform.health) return livePlatform.health;
    const vids = Array.isArray(livePlatform.recentVideos) ? livePlatform.recentVideos : [];
    if (vids.length === 0) {
      return { avgViews: 0, avgLikes: 0, engagementRatePct: 0, momentumPct: null };
    }
    const sumV = vids.reduce((s, v) => s + Number(v.views || 0), 0);
    const sumL = vids.reduce((s, v) => s + Number(v.likes || 0), 0);
    const sumC = vids.reduce((s, v) => s + Number(v.comments || 0), 0);
    const followers = Number(livePlatform.metrics?.subscribers ?? livePlatform.metrics?.followers ?? 0);
    const avgViews = Math.round(sumV / vids.length);
    const avgLikes = Math.round(sumL / vids.length);
    const denom = sumV > 0 ? sumV : followers * vids.length;
    const engagementRatePct = denom > 0 ? Number((((sumL + sumC) / denom) * 100).toFixed(2)) : 0;
    let momentumPct = null;
    if (vids.length >= 3) {
      const useViews = sumV > 0;
      const recentAvg =
        vids.slice(0, 3).reduce((s, v) => s + Number(useViews ? v.views || 0 : v.likes || 0), 0) / 3;
      const base = useViews ? avgViews : avgLikes;
      if (base > 0) momentumPct = Math.round(((recentAvg - base) / base) * 100);
    }
    return { avgViews, avgLikes, engagementRatePct, momentumPct };
  }, [livePlatform]);

  // Auto-generate cached channel coaching once per live connected channel with videos
  useEffect(() => {
    if (
      !authUser ||
      !livePlatform.live ||
      !Array.isArray(livePlatform.recentVideos) ||
      livePlatform.recentVideos.length === 0 ||
      activeCoaching ||
      coachingLoading
    ) {
      return;
    }
    const key = `${authUser.id}:${activePlatform}`;
    if (autoCoachedRef.current.has(key)) return;
    autoCoachedRef.current.add(key);
    loadChannelCoaching(activePlatform, false);
  }, [
    authUser,
    activePlatform,
    livePlatform.live,
    livePlatform.recentVideos,
    activeCoaching,
    coachingLoading,
    loadChannelCoaching,
  ]);

  async function saveChannelNote(platformId, text) {
    if (!authUser) return;
    setNoteStatus("saving");
    try {
      const res = await fetch("/api/channel-analytics?action=notes", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: platformId, noteText: text }),
      });
      if (!res.ok) throw new Error("Save failed");
      invalidateQueryCache("channel_analytics");
      setNoteStatus("saved");
    } catch {
      setNoteStatus("error");
    }
  }

  function handleNoteChange(nextVal) {
    setNotesByPlatform((prev) => ({ ...prev, [activePlatform]: nextVal }));
    if (!authUser) return;
    clearTimeout(noteSaveTimerRef.current);
    noteSaveTimerRef.current = setTimeout(() => {
      saveChannelNote(activePlatform, nextVal);
    }, 850);
  }

  async function openVideoReview(video, forceRefresh = false) {
    if (!authUser) {
      onOpenAuth?.();
      return;
    }
    setSelectedVideo(video);
    setReviewLoading(true);
    setReviewErr("");
    if (forceRefresh || reviewData?.videoId !== video.id) {
      if (!forceRefresh) setReviewData(null);
    }
    try {
      const res = await fetch("/api/channel-analytics?action=video_review", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: activePlatform,
          videoId: video.id,
          forceRefresh,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        onOpenAuth?.();
        return;
      }
      if (res.status === 402 || data.code === "upgrade_required") {
        window.dispatchEvent(
          new CustomEvent("pp:open-pricing", {
            detail: { reason: data.error || "Daily AI review limit reached." },
          })
        );
      }
      if (!res.ok) throw new Error(data.error || "Could not review this video right now.");
      setReviewData({ ...data, videoId: video.id });
      invalidateQueryCache("channel_analytics");
      setReviewedMap((prev) => {
        const list = prev[activePlatform] || [];
        return list.includes(video.id)
          ? prev
          : { ...prev, [activePlatform]: [...list, video.id] };
      });
    } catch (err) {
      setReviewErr(err.message || "Could not review this video.");
    } finally {
      setReviewLoading(false);
    }
  }

  // Match uploaded local videos saved under this platform
  const platformUploads = useMemo(() => {
    return projects.filter((p) => {
      const plats = Array.isArray(p.platforms) ? p.platforms : [];
      if (plats.length === 0) return activePlatform === "youtube";
      return plats.includes(activePlatform);
    });
  }, [projects, activePlatform]);

  const missingHighlights = useMemo(() => {
    const out = [];
    for (const p of platformUploads) {
      for (const m of p.result?.missing || []) {
        out.push({ text: m, video: p.title });
      }
    }
    return out.slice(0, 6);
  }, [platformUploads]);

  return (
    <section className="pp-window" aria-label="Channel and Profile Analytics">
      {!compactHeader && (
      <div className="pp-window-header">
        <div>
          <span className="pp-section-eyebrow">Connected Profiles</span>
          <h1 className="pp-window-title">Channel &amp; Profile Analytics</h1>
          <p className="pp-window-subtitle">
            Track your YouTube Channel, Instagram Profile, and Facebook Page metrics, see what&apos;s
            missing across uploads, and click any video for an AI review.
          </p>
        </div>

        <div className="pp-window-actions">
          <button
            type="button"
            className="pp-btn-ghost"
            onClick={() => loadAnalytics(true)}
            disabled={loading}
          >
            <RefreshCw size={13} className={loading ? "pp-spin" : ""} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button type="button" className="pp-btn-ghost" onClick={onOpenAccounts}>
            <Link2 size={13} aria-hidden="true" />
            <span>Manage Accounts</span>
          </button>
          <button type="button" className="pp-btn-primary" onClick={onOpenAnalyzer}>
            <Sparkles size={13} aria-hidden="true" />
            <span>Check an Idea</span>
          </button>
        </div>
      </div>
      )}

      {/* 3 Platform Switcher Tabs */}
      <div className="pp-platform-tabs-bar" role="tablist" aria-label="Select profile analytics">
        {CHANNELS.map((ch) => {
          const plData = analyticsData?.platforms?.[ch.id];
          const isActive = activePlatform === ch.id;
          return (
            <button
              key={ch.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`pp-platform-tab-btn${isActive ? " is-active" : ""}`}
              onClick={() => {
                setActivePlatform(ch.id);
                setSelectedVideo(null);
                setCoachingErr("");
              }}
            >
              <span
                className="pp-channel-dot"
                style={{ background: ch.accent }}
                aria-hidden="true"
              />
              <span>{ch.label}</span>
              <span className={`pp-channel-state-pill${plData?.live ? " is-live" : ""}`}>
                {plData?.live ? "Live" : plData?.connected ? "Reconnect" : "Not connected"}
              </span>
            </button>
          );
        })}

        {compactHeader && (
          <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
            <button
              type="button"
              className="pp-btn-ghost pp-btn-sm"
              onClick={() => loadAnalytics(true)}
              disabled={loading}
            >
              <RefreshCw size={12} className={loading ? "pp-spin" : ""} />
              <span>Refresh</span>
            </button>
            <button type="button" className="pp-btn-ghost pp-btn-sm" onClick={onOpenAccounts}>
              <Link2 size={12} />
              <span>Accounts</span>
            </button>
          </div>
        )}
      </div>

      {fetchErr && (
        <div className="pp-error" role="alert" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <AlertCircle size={15} />
            <span>{fetchErr}</span>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="pp-btn-ghost pp-btn-xs" onClick={() => loadAnalytics(true)}>
              Retry
            </button>
            <button type="button" className="pp-btn-ghost pp-btn-xs" onClick={onOpenAccounts}>
              Reconnect
            </button>
          </div>
        </div>
      )}

      {/* Profile Header Card */}
      <div className="pp-card pp-glass pp-channel-hero-card">
        <div className="pp-channel-hero-left">
          {livePlatform.avatar ? (
            <img
              src={livePlatform.avatar}
              alt={`${currentChannelMeta.label} avatar`}
              className="pp-channel-avatar"
            />
          ) : (
            <div
              className="pp-channel-avatar-fallback"
              style={{ background: currentChannelMeta.accent }}
            >
              {currentChannelMeta.short}
            </div>
          )}

          <div>
            <div className="pp-channel-name-row">
              <h2>
                {livePlatform.displayName ||
                  livePlatform.handle ||
                  `Your ${currentChannelMeta.label}`}
              </h2>
              {livePlatform.live && <span className="pp-live-badge">LIVE API</span>}
            </div>
            <p className="pp-setting-sub">
              {livePlatform.live
                ? `${livePlatform.handle} · Synced live via official platform API`
                : livePlatform.note ||
                  `Connect your ${currentChannelMeta.label} to view live followers, total views, and click-to-review recent videos.`}
            </p>
          </div>
        </div>

        <div className="pp-channel-hero-right">
          {livePlatform.accountUrl && (
            <a
              href={livePlatform.accountUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="pp-btn-ghost pp-btn-sm"
            >
              <span>Open Profile</span>
              <ExternalLink size={12} />
            </a>
          )}
          {!authUser ? (
            <button type="button" className="pp-btn-primary pp-btn-sm" onClick={onOpenAuth}>
              <span>Sign In to Connect</span>
            </button>
          ) : !livePlatform.live ? (
            <button type="button" className="pp-btn-primary pp-btn-sm" onClick={onOpenAccounts}>
              <Link2 size={13} />
              <span>
                {livePlatform.reconnectRequired
                  ? `Reconnect ${currentChannelMeta.label.split(" ")[0]}`
                  : `Connect ${currentChannelMeta.label}`}
              </span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Zero-Posts / Zero-Reels Notice for Connected Accounts */}
      {livePlatform.live && (livePlatform.recentVideos?.length || 0) === 0 && (
        <div
          className="pp-card pp-glass"
          style={{
            padding: "14px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0, opacity: 0.75 }} />
            <p className="pp-body-text" style={{ margin: 0 }}>
              {activePlatform === "youtube"
                ? "Your YouTube channel has 0 posts and 0 videos yet. Upload your first video or Short to see live analytics."
                : activePlatform === "instagram"
                  ? "Your Instagram account has 0 posts and 0 Reels yet. Publish your first Reel to see live analytics."
                  : "Your Facebook Page has 0 posts and 0 Reels yet. Publish your first Reel to see live analytics."}
            </p>
          </div>
          <button type="button" className="pp-btn-primary pp-btn-sm" onClick={onOpenAnalyzer}>
            <Sparkles size={13} aria-hidden="true" />
            <span>Plan First Video</span>
          </button>
        </div>
      )}

      {/* Collapsible Channel Notes Notepad */}
      <div className="pp-card pp-glass pp-notes-card">
        <div className="pp-notes-head">
          <button
            type="button"
            className="pp-notes-toggle"
            onClick={() => setNotesOpen((v) => !v)}
            aria-expanded={notesOpen}
          >
            {notesOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <NotebookPen size={14} />
            <strong>Channel Notes ({currentChannelMeta.short})</strong>
            <span className="pp-setting-sub">Helps tailor your AI reviews &amp; assistant answers</span>
          </button>
          <div className="pp-notes-actions">
            {noteStatus === "saving" && <span className="pp-optional-badge">Saving…</span>}
            {noteStatus === "saved" && (
              <span className="pp-optional-badge">
                <Check size={10} /> Saved
              </span>
            )}
            {noteStatus === "error" && <span className="pp-optional-badge">Save failed</span>}
            {authUser && notesOpen && (
              <button
                type="button"
                className="pp-btn-ghost pp-btn-xs"
                onClick={() => saveChannelNote(activePlatform, currentNote)}
              >
                Save Note
              </button>
            )}
          </div>
        </div>
        {notesOpen && (
          <textarea
            className="pp-input pp-notes-textarea"
            rows={2}
            maxLength={2000}
            disabled={!authUser}
            value={currentNote}
            onChange={(e) => handleNoteChange(e.target.value)}
            placeholder={
              authUser
                ? "What you're testing, content goals, target audience, or formats to double down on..."
                : "Sign in to save channel notes that personalize your AI assistant & video reviews."
            }
          />
        )}
      </div>

      {/* Platform KPI Row */}
      <div className="pp-kpi-grid">
        {activePlatform === "youtube" ? (
          <>
            <div className="pp-kpi-card pp-glass">
              <span className="pp-kpi-label">
                <Users size={12} /> Subscribers
              </span>
              <strong className="pp-kpi-value">
                {loading ? (
                  <Loader2 size={18} className="pp-spin" />
                ) : livePlatform.metrics ? (
                  <CountUpNumber value={livePlatform.metrics.subscribers} compact formatFn={fmtNum} />
                ) : (
                  "—"
                )}
              </strong>
              <span className="pp-kpi-sub">
                {livePlatform.live ? "Live YouTube channel count" : "Connect YouTube to sync"}
              </span>
            </div>

            <div className="pp-kpi-card pp-glass">
              <span className="pp-kpi-label">
                <Eye size={12} /> Channel Total Views
              </span>
              <strong className="pp-kpi-value">
                {livePlatform.metrics ? (
                  <CountUpNumber value={livePlatform.metrics.totalViews} compact formatFn={fmtNum} />
                ) : (
                  "—"
                )}
              </strong>
              <span className="pp-kpi-sub">
                {livePlatform.live ? "Lifetime channel views" : "Connect YouTube to sync"}
              </span>
            </div>

            <div className="pp-kpi-card pp-glass">
              <span className="pp-kpi-label">
                <Film size={12} /> Published Videos
              </span>
              <strong className="pp-kpi-value">
                {livePlatform.metrics ? (
                  <CountUpNumber value={livePlatform.metrics.videoCount} compact formatFn={fmtNum} />
                ) : (
                  <CountUpNumber value={platformUploads.length} />
                )}
              </strong>
              <span className="pp-kpi-sub">
                {livePlatform.live
                  ? `On YouTube · ${platformUploads.length} in GritReach`
                  : "Saved in Your YouTube Videos"}
              </span>
            </div>
          </>
        ) : activePlatform === "instagram" ? (
          <>
            <div className="pp-kpi-card pp-glass">
              <span className="pp-kpi-label">
                <Users size={12} /> Followers
              </span>
              <strong className="pp-kpi-value">
                {livePlatform.metrics ? (
                  <CountUpNumber value={livePlatform.metrics.followers} compact formatFn={fmtNum} />
                ) : (
                  "—"
                )}
              </strong>
              <span className="pp-kpi-sub">
                {livePlatform.live ? "Live Instagram profile count" : "Connect Instagram to sync"}
              </span>
            </div>

            <div className="pp-kpi-card pp-glass">
              <span className="pp-kpi-label">
                <Film size={12} /> Total Posts &amp; Reels
              </span>
              <strong className="pp-kpi-value">
                {livePlatform.metrics ? (
                  <CountUpNumber value={livePlatform.metrics.posts} compact formatFn={fmtNum} />
                ) : (
                  <CountUpNumber value={platformUploads.length} />
                )}
              </strong>
              <span className="pp-kpi-sub">
                {livePlatform.live ? "Published on Instagram" : "Saved in Your Instagram Videos"}
              </span>
            </div>

            <div className="pp-kpi-card pp-glass">
              <span className="pp-kpi-label">
                <Users size={12} /> Following
              </span>
              <strong className="pp-kpi-value">
                {livePlatform.metrics ? (
                  <CountUpNumber value={livePlatform.metrics.following} compact formatFn={fmtNum} />
                ) : (
                  "—"
                )}
              </strong>
              <span className="pp-kpi-sub">
                {livePlatform.live ? "Accounts followed" : "Connect Instagram to sync"}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="pp-kpi-card pp-glass">
              <span className="pp-kpi-label">
                <Users size={12} /> Page Followers
              </span>
              <strong className="pp-kpi-value">
                {livePlatform.metrics ? (
                  <CountUpNumber value={livePlatform.metrics.followers} compact formatFn={fmtNum} />
                ) : (
                  "—"
                )}
              </strong>
              <span className="pp-kpi-sub">
                {livePlatform.live ? "Live Facebook Page followers" : "Connect Facebook to sync"}
              </span>
            </div>

            <div className="pp-kpi-card pp-glass">
              <span className="pp-kpi-label">
                <Heart size={12} /> Page Likes
              </span>
              <strong className="pp-kpi-value">
                {livePlatform.metrics ? (
                  <CountUpNumber value={livePlatform.metrics.likes} compact formatFn={fmtNum} />
                ) : (
                  "—"
                )}
              </strong>
              <span className="pp-kpi-sub">
                {livePlatform.live ? "Total Page likes" : "Connect Facebook to sync"}
              </span>
            </div>

            <div className="pp-kpi-card pp-glass">
              <span className="pp-kpi-label">
                <Film size={12} /> Facebook Videos
              </span>
              <strong className="pp-kpi-value">
                {livePlatform.metrics ? (
                  <CountUpNumber value={livePlatform.metrics.videos} compact formatFn={fmtNum} />
                ) : (
                  <CountUpNumber value={platformUploads.length} />
                )}
              </strong>
              <span className="pp-kpi-sub">
                {livePlatform.live ? "Recent Page videos" : "Saved in Your Facebook Videos"}
              </span>
            </div>
          </>
        )}

        <div className="pp-kpi-card pp-glass">
          <span className="pp-kpi-label">
            <BarChart3 size={12} /> Avg {activePlatform === "instagram" ? "Likes / Post" : "Views / Video"}
          </span>
          <strong className="pp-kpi-value">
            {livePlatform.live && livePlatform.recentVideos?.length > 0 ? (
              <CountUpNumber
                value={activePlatform === "instagram" ? channelHealth.avgLikes : channelHealth.avgViews}
                compact
                formatFn={fmtNum}
              />
            ) : (
              "—"
            )}
          </strong>
          <span className="pp-kpi-sub">
            {livePlatform.live
              ? `Across last ${livePlatform.recentVideos?.length || 0} uploads`
              : "Connect profile to compute"}
          </span>
        </div>

        <div className="pp-kpi-card pp-glass">
          <span className="pp-kpi-label">
            <Heart size={12} /> Engagement Rate
          </span>
          <strong className="pp-kpi-value">
            {livePlatform.live && livePlatform.recentVideos?.length > 0
              ? `${channelHealth.engagementRatePct}%`
              : "—"}
          </strong>
          <span className="pp-kpi-sub">
            {livePlatform.live ? "Likes + comments ratio" : "Connect profile to compute"}
          </span>
        </div>

        <div className="pp-kpi-card pp-glass">
          <span className="pp-kpi-label">
            {channelHealth.momentumPct !== null && channelHealth.momentumPct < 0 ? (
              <TrendingDown size={12} />
            ) : (
              <TrendingUp size={12} />
            )}{" "}
            Recent Momentum
          </span>
          <strong className="pp-kpi-value">
            {livePlatform.live && channelHealth.momentumPct !== null
              ? `${channelHealth.momentumPct > 0 ? "+" : ""}${channelHealth.momentumPct}%`
              : "—"}
          </strong>
          <span className="pp-kpi-sub">
            {livePlatform.live && channelHealth.momentumPct !== null
              ? "Last 3 videos vs channel avg"
              : "Needs 3+ recent videos"}
          </span>
        </div>
      </div>

      {/* TOP-OF-PAGE "WHAT'S MISSING & HOW TO IMPROVE" ACTION CARD */}
      <article className="pp-card pp-glass pp-coaching-card">
        <div className="pp-coaching-head">
          <div>
            <span className="pp-section-eyebrow">Channel Diagnosis</span>
            <h2 className="pp-card-title" style={{ marginTop: 2 }}>
              What&apos;s Missing &amp; How to Improve ({currentChannelMeta.label.split(" ")[0]})
            </h2>
          </div>

          <div className="pp-coaching-head-actions">
            {activeCoachingEntry?.updatedAt && (
              <span className="pp-optional-badge">
                Updated {fmtRelativeTime(activeCoachingEntry.updatedAt)}
              </span>
            )}
            {livePlatform.live && livePlatform.recentVideos?.length > 0 && (
              <button
                type="button"
                className="pp-btn-ghost pp-btn-sm"
                disabled={coachingLoading}
                onClick={() => loadChannelCoaching(activePlatform, true)}
              >
                <RefreshCw size={12} className={coachingLoading ? "pp-spin" : ""} />
                <span>{activeCoaching ? "Refresh Analysis" : "Analyze Channel"}</span>
              </button>
            )}
            {onAskAssistant && (
              <button
                type="button"
                className="pp-btn-primary pp-btn-sm"
                onClick={() => onAskAssistant("What's missing in my videos?")}
              >
                <Bot size={13} />
                <span>Ask GritReach AI</span>
              </button>
            )}
          </div>
        </div>

        {!authUser ? (
          <div className="pp-coaching-connect-row">
            <p className="pp-body-text">
              Sign in and link YouTube, Instagram, or Facebook to get a concrete breakdown of what&apos;s
              working and what&apos;s holding your recent videos back.
            </p>
            <button type="button" className="pp-btn-primary pp-btn-sm" onClick={onOpenAuth}>
              Sign In
            </button>
          </div>
        ) : !livePlatform.live ? (
          <div className="pp-coaching-connect-row">
            <p className="pp-body-text">
              {livePlatform.reconnectRequired
                ? livePlatform.note || `Your ${currentChannelMeta.label} session expired. Reconnect to sync fresh stats.`
                : `Connect your ${currentChannelMeta.label} to unlock real outlier detection, engagement trends, and video-by-video improvement fixes.`}
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="pp-btn-primary pp-btn-sm" onClick={onOpenAccounts}>
                <Link2 size={13} />
                <span>
                  {livePlatform.reconnectRequired
                    ? `Reconnect ${currentChannelMeta.label.split(" ")[0]}`
                    : `Connect ${currentChannelMeta.label.split(" ")[0]}`}
                </span>
              </button>
              {livePlatform.connected && (
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm"
                  onClick={() => loadAnalytics(true)}
                >
                  <RefreshCw size={12} />
                  <span>Retry</span>
                </button>
              )}
            </div>
          </div>
        ) : coachingLoading ? (
          <div className="pp-coaching-loading">
            <Loader2 size={16} className="pp-spin" />
            <span>Auditing your recent {currentChannelMeta.label.split(" ")[0]} uploads against your channel baseline...</span>
          </div>
        ) : coachingErr ? (
          <div className="pp-coaching-connect-row">
            <p className="pp-body-text" style={{ color: "var(--pp-danger, #b91c1c)" }}>
              {coachingErr}
            </p>
            <button
              type="button"
              className="pp-btn-ghost pp-btn-sm"
              onClick={() => loadChannelCoaching(activePlatform, true)}
            >
              Retry Analysis
            </button>
          </div>
        ) : activeCoaching ? (
          <div className="pp-coaching-body">
            {activeCoaching.summary && (
              <p className="pp-coaching-summary">{activeCoaching.summary}</p>
            )}
            <div className="pp-coaching-cols">
              <div className="pp-coaching-col">
                <h3>
                  <CheckCircle2 size={13} /> What&apos;s working right now
                </h3>
                <ul>
                  {(activeCoaching.whatsWorking || []).map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
              <div className="pp-coaching-col">
                <h3>
                  <AlertCircle size={13} /> What&apos;s missing / holding growth back
                </h3>
                <ul>
                  {(activeCoaching.whatsMissing || []).map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
              <div className="pp-coaching-col">
                <h3>
                  <Sparkles size={13} /> Top 3 fixes for your next video
                </h3>
                <ol>
                  {(activeCoaching.topFixes || []).map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        ) : (
          <div className="pp-coaching-connect-row">
            <p className="pp-body-text">
              {livePlatform.recentVideos?.length > 0
                ? "Run a quick channel diagnosis to pinpoint what's working and what's holding your views back."
                : `No public recent videos were returned from ${currentChannelMeta.label} yet.`}
            </p>
            {livePlatform.recentVideos?.length > 0 && (
              <button
                type="button"
                className="pp-btn-primary pp-btn-sm"
                onClick={() => loadChannelCoaching(activePlatform, false)}
              >
                <Sparkles size={13} />
                <span>Generate Diagnosis</span>
              </button>
            )}
          </div>
        )}
      </article>

      {/* Two-Column Breakdown: Click-Any-Video Reviews + What's Missing */}
      <div className="pp-insights-grid">
        <article className="pp-card pp-glass">
          <div className="pp-card-header">
            <Film size={15} className="pp-card-icon" aria-hidden="true" />
            <h2 className="pp-card-title">
              Recent {currentChannelMeta.label} Videos (Click to Review)
            </h2>
          </div>

          {livePlatform.recentVideos && livePlatform.recentVideos.length > 0 ? (
            <div className="pp-channel-video-list">
              {livePlatform.recentVideos.map((v) => {
                const isReviewed = reviewedSet.has(v.id);
                const isSelected = selectedVideo?.id === v.id;
                const useViews = activePlatform !== "instagram" && channelHealth.avgViews > 0;
                const metricVal = useViews ? Number(v.views || 0) : Number(v.likes || 0);
                const baselineAvg = useViews ? channelHealth.avgViews : channelHealth.avgLikes;
                const deltaPct =
                  baselineAvg > 0 ? Math.round(((metricVal - baselineAvg) / baselineAvg) * 100) : null;
                return (
                  <button
                    key={v.id}
                    type="button"
                    className={`pp-channel-video-row is-clickable${isSelected ? " is-selected" : ""}`}
                    onClick={() => openVideoReview(v, false)}
                  >
                    {v.thumbnail && (
                      <img src={v.thumbnail} alt={v.title} className="pp-channel-video-thumb" />
                    )}
                    <div className="pp-channel-video-info">
                      <div className="pp-channel-video-title-row">
                        <strong>{v.title}</strong>
                        <div style={{ display: "flex", gap: 5, alignItems: "center", flexShrink: 0 }}>
                          {deltaPct !== null && (
                            <span
                              className={`pp-avg-delta-pill${deltaPct >= 0 ? " is-up" : " is-down"}`}
                            >
                              {deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`} vs avg
                            </span>
                          )}
                          {isReviewed && <span className="pp-reviewed-chip">Reviewed</span>}
                        </div>
                      </div>
                      <div className="pp-channel-video-metrics">
                        {v.views > 0 && (
                          <span>
                            <Eye size={11} /> {fmtNum(v.views)}
                          </span>
                        )}
                        {v.likes > 0 && (
                          <span>
                            <Heart size={11} /> {fmtNum(v.likes)}
                          </span>
                        )}
                        {v.comments > 0 && (
                          <span>
                            <MessageSquare size={11} /> {fmtNum(v.comments)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="pp-channel-empty">
              <p className="pp-body-text">
                {livePlatform.live
                  ? `No public recent videos returned from ${currentChannelMeta.label} yet.`
                  : `Link ${currentChannelMeta.label} in Accounts to pull your live uploads and click any video for an AI review.`}
              </p>
              <button
                type="button"
                className="pp-btn-ghost pp-btn-sm"
                onClick={livePlatform.live ? onOpenProjects : onOpenAccounts}
              >
                <span>{livePlatform.live ? "Open Your Videos" : `Connect ${currentChannelMeta.label}`}</span>
              </button>
            </div>
          )}
        </article>

        <article className="pp-card pp-glass">
          <div className="pp-card-header">
            <AlertCircle size={15} className="pp-card-icon" aria-hidden="true" />
            <h2 className="pp-card-title">
              Draft Review Highlights ({currentChannelMeta.label.split(" ")[0]})
            </h2>
          </div>

          {missingHighlights.length === 0 ? (
            <div className="pp-channel-empty">
              <p className="pp-body-text">
                {livePlatform.live
                  ? "Click any recent video on the left for a deep video-by-video hook & title review, or review local drafts in Projects."
                  : `Connect ${currentChannelMeta.label} to pull live videos and see exact fixes tailored to your channel.`}
              </p>
              <button
                type="button"
                className="pp-btn-ghost pp-btn-sm"
                onClick={livePlatform.live ? onOpenProjects : onOpenAccounts}
              >
                <span>{livePlatform.live ? "Open Projects" : `Connect ${currentChannelMeta.label}`}</span>
              </button>
            </div>
          ) : (
            <ul className="pp-gap-list">
              {missingHighlights.map((item, idx) => (
                <li key={idx}>
                  <span className="pp-gap-text">{item.text}</span>
                  <span className="pp-gap-src">{item.video}</span>
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>

      {/* Click-Any-Video AI Review Drawer / Mobile Sheet */}
      {selectedVideo && (
        <div
          className="pp-review-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`AI Review for ${selectedVideo.title}`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedVideo(null);
          }}
        >
          <div className="pp-review-drawer pp-glass">
            <div className="pp-review-drawer-head">
              <div>
                <span className="pp-optional-badge">
                  {currentChannelMeta.short} AI Video Review
                </span>
                <h3>{selectedVideo.title}</h3>
              </div>
              <button
                type="button"
                className="pp-icon-btn"
                onClick={() => setSelectedVideo(null)}
                aria-label="Close review drawer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="pp-review-metrics-strip">
              <div>
                <small>Views</small>
                <strong>{fmtNum(selectedVideo.views)}</strong>
              </div>
              <div>
                <small>Likes</small>
                <strong>{fmtNum(selectedVideo.likes)}</strong>
              </div>
              <div>
                <small>Comments</small>
                <strong>{fmtNum(selectedVideo.comments)}</strong>
              </div>
              {reviewData?.metrics?.baseline?.avgViews > 0 && (
                <div>
                  <small>Channel Avg Views</small>
                  <strong>{fmtNum(reviewData.metrics.baseline.avgViews)}</strong>
                </div>
              )}
            </div>

            {reviewLoading ? (
              <div className="pp-review-loading">
                <Loader2 size={20} className="pp-spin" />
                <span>Reviewing performance &amp; hook against your channel…</span>
              </div>
            ) : reviewErr ? (
              <div className="pp-error" role="alert">
                <AlertCircle size={14} />
                <span>{reviewErr}</span>
              </div>
            ) : reviewData?.review ? (
              <div className="pp-review-body">
                <div className="pp-review-verdict-row">
                  <strong>
                    {reviewData.review.verdict} · {reviewData.review.score}/100
                  </strong>
                  <span className="pp-optional-badge">
                    {reviewData.cached ? "Cached" : "Fresh"} · {fmtRelativeTime(reviewData.updatedAt)}
                  </span>
                </div>
                {reviewData.review.comparedToChannelAvg && (
                  <p className="pp-setting-sub">{reviewData.review.comparedToChannelAvg}</p>
                )}

                {reviewData.review.whatWorked?.length > 0 && (
                  <div className="pp-review-sec">
                    <span className="pp-label">What Worked</span>
                    <ul>
                      {reviewData.review.whatWorked.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {reviewData.review.whatHeldItBack?.length > 0 && (
                  <div className="pp-review-sec">
                    <span className="pp-label">What Held It Back</span>
                    <ul>
                      {reviewData.review.whatHeldItBack.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {reviewData.review.hookAndTitleFix?.length > 0 && (
                  <div className="pp-review-sec">
                    <span className="pp-label">Title &amp; Hook Fixes</span>
                    <ul>
                      {reviewData.review.hookAndTitleFix.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {reviewData.review.nextAction && (
                  <div className="pp-review-next-box">
                    <span className="pp-label">1 Concrete Next Step</span>
                    <p>{reviewData.review.nextAction}</p>
                  </div>
                )}
              </div>
            ) : null}

            <div className="pp-review-drawer-actions">
              <button
                type="button"
                className="pp-btn-ghost pp-btn-sm"
                onClick={() => openVideoReview(selectedVideo, true)}
                disabled={reviewLoading}
              >
                <RefreshCw size={12} className={reviewLoading ? "pp-spin" : ""} />
                <span>Refresh Review</span>
              </button>
              {onUseTopicInIdea && (
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-sm"
                  onClick={() => {
                    const nextIdea =
                      reviewData?.review?.hookAndTitleFix?.[0] ||
                      `Follow-up to: ${selectedVideo.title}`;
                    setSelectedVideo(null);
                    onUseTopicInIdea(nextIdea);
                  }}
                >
                  <Wand2 size={12} />
                  <span>Open in Idea / Script</span>
                </button>
              )}
              {selectedVideo.url && (
                <a
                  href={selectedVideo.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pp-btn-ghost pp-btn-sm"
                >
                  <ExternalLink size={12} />
                  <span>Watch</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
