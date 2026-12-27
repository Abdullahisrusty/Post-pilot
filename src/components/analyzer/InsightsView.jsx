import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  ExternalLink,
  Eye,
  Film,
  Heart,
  Link2,
  Loader2,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Users,
} from "lucide-react";
import CountUpNumber from "../ui/CountUpNumber.jsx";

const CHANNELS = [
  { id: "youtube", label: "YouTube Channel", short: "YT", accent: "#ef4444" },
  { id: "instagram", label: "Instagram Profile", short: "IG", accent: "#e1306c" },
  { id: "facebook", label: "Facebook Page", short: "FB", accent: "#1877f2" },
];

function fmtNum(n) {
  const v = Number(n) || 0;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return String(v);
}

/**
 * Your Channel & Profile Analytics:
 * Live YouTube Channel, Instagram Profile, and Facebook Page stats via /api/channel-analytics,
 * paired with your uploaded video review insights for each platform.
 */
export default function InsightsView({
  projects = [],
  authUser = null,
  platformConnections = [],
  onOpenAnalyzer,
  onOpenProjects,
  onOpenAccounts,
  onOpenAuth,
}) {
  const [activePlatform, setActivePlatform] = useState("youtube");
  const [loading, setLoading] = useState(false);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [fetchErr, setFetchErr] = useState("");
  const abortRef = useRef(null);

  const loadAnalytics = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setFetchErr("");
    try {
      const res = await fetch("/api/channel-analytics", { signal: controller.signal });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        onOpenAuth?.();
        return;
      }
      if (!res.ok) throw new Error(data.error || "Could not load channel analytics.");
      setAnalyticsData(data);
    } catch (err) {
      if (err?.name === "AbortError") return;
      setFetchErr(err.message || "Could not load channel analytics.");
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [onOpenAuth]);

  useEffect(() => {
    loadAnalytics();
    return () => abortRef.current?.abort();
  }, [loadAnalytics, authUser, platformConnections]);

  const currentChannelMeta = CHANNELS.find((c) => c.id === activePlatform) || CHANNELS[0];
  const livePlatform = analyticsData?.platforms?.[activePlatform] || {
    connected: false,
    live: false,
    recentVideos: [],
  };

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

  const avgPerformanceScore = useMemo(() => {
    const scored = platformUploads.filter((p) => p.result?.verdict);
    if (scored.length === 0) return null;
    const map = { High: 88, Medium: 64, Low: 38 };
    const sum = scored.reduce((acc, p) => acc + (map[p.result.verdict] || 60), 0);
    return Math.round(sum / scored.length);
  }, [platformUploads]);

  return (
    <section className="pp-window" aria-label="Channel and Profile Analytics">
      <div className="pp-window-header">
        <div>
          <span className="pp-section-eyebrow">Connected Profiles</span>
          <h1 className="pp-window-title">Channel &amp; Profile Analytics</h1>
          <p className="pp-window-subtitle">
            Track your YouTube Channel, Instagram Profile, and Facebook Page metrics alongside your
            uploaded video reviews.
          </p>
        </div>

        <div className="pp-window-actions">
          <button
            type="button"
            className="pp-btn-ghost"
            onClick={loadAnalytics}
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
            <span>Analyze a Video</span>
          </button>
        </div>
      </div>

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
              onClick={() => setActivePlatform(ch.id)}
            >
              <span
                className="pp-channel-dot"
                style={{ background: ch.accent }}
                aria-hidden="true"
              />
              <span>{ch.label}</span>
              <span className={`pp-channel-state-pill${plData?.live ? " is-live" : ""}`}>
                {plData?.live ? "Live" : plData?.connected ? "Linked" : "Not connected"}
              </span>
            </button>
          );
        })}
      </div>

      {fetchErr && (
        <div className="pp-error" role="alert">
          <AlertCircle size={15} />
          <span>{fetchErr}</span>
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
                  `Connect your ${currentChannelMeta.label} to view live followers, total views, and recent post stats.`}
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
                  ? `On YouTube · ${platformUploads.length} in Post Pilot`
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
            <BarChart3 size={12} /> Avg Video Score
          </span>
          <strong className="pp-kpi-value">
            {avgPerformanceScore !== null ? (
              <CountUpNumber value={avgPerformanceScore} suffix="/100" />
            ) : (
              "—"
            )}
          </strong>
          <span className="pp-kpi-sub">
            From your Post Pilot AI reviews ({platformUploads.length} videos)
          </span>
        </div>
      </div>

      {/* Two-Column Breakdown: Live Recent Videos + What's Missing across this platform */}
      <div className="pp-insights-grid">
        <article className="pp-card pp-glass">
          <div className="pp-card-header">
            <Film size={15} className="pp-card-icon" aria-hidden="true" />
            <h2 className="pp-card-title">
              Recent {currentChannelMeta.label} Videos
            </h2>
          </div>

          {livePlatform.recentVideos && livePlatform.recentVideos.length > 0 ? (
            <div className="pp-channel-video-list">
              {livePlatform.recentVideos.map((v) => (
                <a
                  key={v.id}
                  href={v.url || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pp-channel-video-row"
                >
                  {v.thumbnail && (
                    <img src={v.thumbnail} alt={v.title} className="pp-channel-video-thumb" />
                  )}
                  <div className="pp-channel-video-info">
                    <strong>{v.title}</strong>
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
                </a>
              ))}
            </div>
          ) : (
            <div className="pp-channel-empty">
              <p className="pp-body-text">
                {livePlatform.live
                  ? `No public recent videos returned from ${currentChannelMeta.label} yet.`
                  : `Link ${currentChannelMeta.label} in Accounts to pull your live uploads and view counts here.`}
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
              What&apos;s Missing in Your {currentChannelMeta.label.split(" ")[0]} Drafts
            </h2>
          </div>

          {missingHighlights.length === 0 ? (
            <div className="pp-channel-empty">
              <p className="pp-body-text">
                Upload a video under Your Videos or Check Idea to track recurring hook &amp;
                retention fixes for {currentChannelMeta.label}.
              </p>
              <button type="button" className="pp-btn-ghost pp-btn-sm" onClick={onOpenProjects}>
                <span>Go to Your Videos</span>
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
    </section>
  );
}
